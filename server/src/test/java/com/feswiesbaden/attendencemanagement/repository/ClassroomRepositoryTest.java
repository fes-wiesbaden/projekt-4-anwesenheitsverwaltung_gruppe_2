package com.feswiesbaden.attendencemanagement.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;

import com.feswiesbaden.attendencemanagement.entity.Classroom;
import com.feswiesbaden.attendencemanagement.entity.Role;
import com.feswiesbaden.attendencemanagement.entity.User;

@DataJpaTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:classroomrepo;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class ClassroomRepositoryTest {

    @Autowired
    private ClassroomRepository classroomRepository;

    @Autowired
    private UserRepository userRepository;

    private Classroom class10A;
    private Classroom class10B;
    private Classroom class10C;

    @BeforeEach
    void setUp() {
        class10A = classroom("10A");
        class10B = classroom("10B");
        class10C = classroom("10C");

        // Entities stay managed in the test transaction, so the
        // teacher/own-classroom mutations below are visible to the query.
        classroomRepository.saveAll(List.of(class10A, class10B, class10C));
    }

    @Test
    void returnsDistinctEntitiesForTaughtAndOwnClassroom() {
        User teacher = user("teacher1");
        class10A.getTeachers().add(teacher);
        class10C.getTeachers().add(teacher);
        teacher.setMyClassroom(class10A); // reached via BOTH paths
        userRepository.save(teacher);

        List<Classroom> result =
                classroomRepository.findClassroomsByTeacherUsername("teacher1");

        // 10A must appear exactly once despite both query paths.
        assertThat(result).extracting(Classroom::getClassroomName)
                .containsExactlyInAnyOrder("10A", "10C");
    }

    @Test
    void returnsOwnClassroomForUserWithoutTeachingAssignment() {
        User owner = user("owner1");
        owner.setMyClassroom(class10B);
        userRepository.save(owner);

        List<Classroom> result =
                classroomRepository.findClassroomsByTeacherUsername("owner1");

        // 10B is reachable only through the myClassroom OR clause.
        assertThat(result).extracting(Classroom::getClassroomName)
                .containsExactly("10B");
    }

    @Test
    void returnsEmptyListForUserWithoutClassrooms() {
        userRepository.save(user("nobody"));

        assertThat(classroomRepository
                .findClassroomsByTeacherUsername("nobody"))
                .isEmpty();
    }

    private Classroom classroom(String name) {
        Classroom classroom = new Classroom();
        classroom.setClassroomName(name);
        return classroom;
    }

    private User user(String username) {
        User user = new User();
        user.setUsername(username);
        user.setPassword("secret");
        user.setRole(Role.TEACHER);
        return user;
    }
}
